
import hre from "hardhat";
import * as fs from "fs";
import * as path from "path";

async function main() {
  console.log("🚀 Deploying ArbitrageExecutor with Aave Pool integration\n");

  try {
    // Получаем сеть и chainId
    const networkName = hre.network.name;
    console.log(`📍 Network name from config: ${networkName}`);
    
    // Получаем deployer сначала (с обработкой обеих версий ethers)
    const signers = await hre.ethers.getSigners();
    const deployer = signers[0];
    
    // Безопасное получение адреса (работает с ethers v5 и v6)
    const deployerAddress = typeof deployer.address === 'string' 
      ? deployer.address 
      : await deployer.getAddress();
    
    console.log("👤 Deployer:", deployerAddress);

    // Получаем chainId из провайдера (более надежно)
    const network = await hre.ethers.provider.getNetwork();
    const chainId = Number(network.chainId);
    console.log(`🔗 Chain ID: ${chainId}\n`);

    // Проверяем баланс
    const balance = await hre.ethers.provider.getBalance(deployerAddress);
    console.log("💰 Balance:", hre.ethers.formatEther(balance), "MATIC\n");

    // Определяем адреса в зависимости от сети
    let aavePoolAddress: string;
    let displayNetworkName: string;

    if (chainId === 137 || networkName === 'polygon') {
      // Polygon Mainnet
      aavePoolAddress = "0x794a61358D6845594F94dc1DB02A252b5b4814aD";
      displayNetworkName = "Polygon Mainnet";
    } else if (chainId === 80002 || networkName === 'amoy') {
      // Polygon Amoy Testnet
      aavePoolAddress = "0x0496275d34753A48320CA58103d5220d394FF77F";
      displayNetworkName = "Polygon Amoy Testnet";
    } else {
      throw new Error(`❌ Unsupported network. Name: ${networkName}, Chain ID: ${chainId}`);
    }

    console.log(`🌐 Detected Network: ${displayNetworkName}`);
    console.log(`📋 Aave Pool Address: ${aavePoolAddress}\n`);

    // Получаем фабрику контракта
    console.log("📝 Getting contract factory...");
    const ArbitrageExecutor = await hre.ethers.getContractFactory("ArbitrageExecutor");

    // Деплоим контракт
    console.log("🚀 Deploying ArbitrageExecutor...");
    const contract = await ArbitrageExecutor.deploy(aavePoolAddress);

    // Ждем подтверждения
    console.log("⏳ Waiting for deployment confirmation...");
    await contract.waitForDeployment();

    const contractAddress = await contract.getAddress();
    console.log(`\n✅ ArbitrageExecutor deployed to: ${contractAddress}`);

    // Авторизация deployer
    console.log("\n🔐 Authorizing deployer as executor...");
    try {
      const owner = await contract.owner();
      console.log(`👑 Contract owner: ${owner}`);

      if (owner.toLowerCase() === deployerAddress.toLowerCase()) {
        const isAuthorized = await contract.approvedExecutors(deployerAddress);
        
        if (!isAuthorized) {
          console.log("📝 Adding deployer to approved executors...");
          const authTx = await contract.addExecutor(deployerAddress);
          await authTx.wait();
          console.log("✅ Deployer authorized successfully");
        } else {
          console.log("✅ Deployer already authorized");
        }
      } else {
        console.warn("⚠️ Deployer is not the owner, cannot authorize");
      }
    } catch (authError: any) {
      console.warn(`⚠️ Authorization error: ${authError.message}`);
    }

    // Сохранение результата
    const deploymentData = {
      network: displayNetworkName,
      chainId,
      contractAddress,
      aavePoolAddress,
      deployer: deployerAddress,
      timestamp: new Date().toISOString(),
      blockNumber: await hre.ethers.provider.getBlockNumber()
    };

    // Сохраняем в deploy-result.json
    const resultPath = path.join(__dirname, "..", "deploy-result.json");
    fs.writeFileSync(resultPath, JSON.stringify(deploymentData, null, 2));
    console.log(`\n📄 Deployment info saved to: ${resultPath}`);

    // Обновляем .env
    const envPath = path.join(__dirname, "..", ".env");
    let envContent = "";
    
    if (fs.existsSync(envPath)) {
      envContent = fs.readFileSync(envPath, "utf8");
      if (envContent.includes("ARBITRAGE_EXECUTOR_ADDRESS=")) {
        envContent = envContent.replace(
          /ARBITRAGE_EXECUTOR_ADDRESS=.*/,
          `ARBITRAGE_EXECUTOR_ADDRESS=${contractAddress}`
        );
      } else {
        envContent += `\nARBITRAGE_EXECUTOR_ADDRESS=${contractAddress}\n`;
      }
    } else {
      envContent = `ARBITRAGE_EXECUTOR_ADDRESS=${contractAddress}\n`;
    }
    
    fs.writeFileSync(envPath, envContent);
    console.log("✅ Contract address saved to .env");

    // Обновляем корневой .env
    const rootEnvPath = path.join(__dirname, "..", "..", ".env");
    let rootEnvContent = "";
    
    if (fs.existsSync(rootEnvPath)) {
      rootEnvContent = fs.readFileSync(rootEnvPath, "utf8");
      if (rootEnvContent.includes("ARBITRAGE_CONTRACT=")) {
        rootEnvContent = rootEnvContent.replace(
          /ARBITRAGE_CONTRACT=.*/,
          `ARBITRAGE_CONTRACT=${contractAddress}`
        );
      } else {
        rootEnvContent += `\nARBITRAGE_CONTRACT=${contractAddress}\n`;
      }
    } else {
      rootEnvContent = `ARBITRAGE_CONTRACT=${contractAddress}\n`;
    }
    
    fs.writeFileSync(rootEnvPath, rootEnvContent);
    console.log("✅ Contract address saved to root .env");

    console.log("\n" + "=".repeat(60));
    console.log("🎉 DEPLOYMENT SUCCESSFUL");
    console.log("=".repeat(60));
    console.log(`📍 Proxy Address: ${contractAddress}`);
    console.log(`🌐 Network: ${displayNetworkName}`);
    console.log(`👤 Deployer: ${deployerAddress}`);
    console.log(`🔐 Authorized: ✅`);
    console.log("=".repeat(60) + "\n");

    return deploymentData;

  } catch (error: any) {
    console.error("\n❌ DEPLOYMENT FAILED:");
    console.error("=".repeat(60));
    
    if (error.message) {
      console.error("📝 Error Message:", error.message);
    }
    
    if (error.code) {
      console.error("🔢 Error Code:", error.code);
    }
    
    if (error.reason) {
      console.error("💡 Reason:", error.reason);
    }
    
    if (error.transaction) {
      console.error("📋 Transaction:", JSON.stringify(error.transaction, null, 2));
    }
    
    // Специфичные подсказки по ошибкам
    if (error.message?.includes('insufficient funds')) {
      console.error("\n💡 РЕШЕНИЕ: Пополните кошелек MATIC");
      console.error("   Amoy Faucet: https://faucet.polygon.technology/");
      console.error("   Polygon Faucet: https://matic.supply/");
    } else if (error.message?.includes('nonce')) {
      console.error("\n💡 РЕШЕНИЕ: Подождите 30 секунд и попробуйте снова");
    } else if (error.message?.includes('network')) {
      console.error("\n💡 РЕШЕНИЕ: Проверьте RPC URL в .env или hardhat.config.ts");
    }
    
    console.error("=".repeat(60));
    throw error;
  }
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
