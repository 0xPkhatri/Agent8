import fs from "node:fs";
import path from "node:path";
import { ethers } from "hardhat";

const DEPLOYMENTS_PATH = path.resolve(__dirname, "../../config/deployments.json");

async function main() {
  const [owner] = await ethers.getSigners();
  const network = await ethers.provider.getNetwork();
  console.log(`Deploying WardVault contracts on chainId=${network.chainId} as ${owner.address}`);

  const TestToken = await ethers.getContractFactory("TestToken");
  const wHbar = await TestToken.deploy("Wrapped HBAR", "wHBAR", 8);
  await wHbar.waitForDeployment();
  const wHbarAddr = await wHbar.getAddress();
  console.log(`wHBAR deployed: ${wHbarAddr}`);

  const wUsdc = await TestToken.deploy("Wrapped USDC", "wUSDC", 6);
  await wUsdc.waitForDeployment();
  const wUsdcAddr = await wUsdc.getAddress();
  console.log(`wUSDC deployed: ${wUsdcAddr}`);

  const WardAmmDex = await ethers.getContractFactory("WardAmmDex");
  const dex = await WardAmmDex.deploy(wHbarAddr, wUsdcAddr);
  await dex.waitForDeployment();
  const dexAddr = await dex.getAddress();
  console.log(`WardAmmDex deployed: ${dexAddr}`);

  const WardVault = await ethers.getContractFactory("WardVault");
  const vault = await WardVault.deploy(dexAddr);
  await vault.waitForDeployment();
  const vaultAddr = await vault.getAddress();
  console.log(`WardVault deployed: ${vaultAddr}`);

  // Seed WardAmmDex with 500,000 wHBAR & 100,000 wUSDC ($0.20 / wHBAR)
  const poolBase = ethers.parseUnits("500000", 8);
  const poolQuote = ethers.parseUnits("100000", 6);
  console.log("Minting and seeding WardAmmDex liquidity...");
  await (await wHbar.mint(owner.address, poolBase)).wait();
  await (await wUsdc.mint(owner.address, poolQuote)).wait();
  await (await wHbar.approve(dexAddr, poolBase)).wait();
  await (await wUsdc.approve(dexAddr, poolQuote)).wait();
  const liqTx = await dex.addLiquidity(poolBase, poolQuote);
  await liqTx.wait();
  console.log(`Liquidity seeded tx: ${liqTx.hash}`);

  // Fund WardVault with 500 wUSDC & 2,500 wHBAR
  console.log("Funding WardVault with 500 wUSDC and 2,500 wHBAR...");
  await (await wUsdc.mint(vaultAddr, ethers.parseUnits("500", 6))).wait();
  await (await wHbar.mint(vaultAddr, ethers.parseUnits("2500", 8))).wait();

  const deployments = JSON.parse(fs.readFileSync(DEPLOYMENTS_PATH, "utf-8"));
  deployments.hederaTestnet.wardVault.wHbarAddress = wHbarAddr;
  deployments.hederaTestnet.wardVault.wUsdcAddress = wUsdcAddr;
  deployments.hederaTestnet.wardVault.dexAddress = dexAddr;
  deployments.hederaTestnet.wardVault.vaultAddress = vaultAddr;
  fs.writeFileSync(DEPLOYMENTS_PATH, `${JSON.stringify(deployments, null, 2)}\n`, "utf-8");

  console.log("\nSaved verified addresses to config/deployments.json:");
  console.log(`  WardVault : https://hashscan.io/testnet/contract/${vaultAddr}`);
  console.log(`  WardAmmDex: https://hashscan.io/testnet/contract/${dexAddr}`);
  console.log(`  wHBAR     : https://hashscan.io/testnet/contract/${wHbarAddr}`);
  console.log(`  wUSDC     : https://hashscan.io/testnet/contract/${wUsdcAddr}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
