import type { HardhatUserConfig } from "hardhat/config";
import "@nomicfoundation/hardhat-toolbox";
import * as dotenv from "dotenv";

dotenv.config();

const hederaRpcUrl = process.env.HEDERA_RPC_URL || "https://testnet.hashio.io/api";
const hederaAccounts = [
  process.env.HEDERA_OWNER_PRIVATE_KEY,
  process.env.HEDERA_AGENT_PRIVATE_KEY,
].filter((key): key is string => Boolean(key && key.trim().length > 0));

const config: HardhatUserConfig = {
  solidity: {
    version: "0.8.24",
    settings: {
      optimizer: {
        enabled: true,
        runs: 200,
      },
    },
  },
  networks: {
    hardhat: {
      chainId: 31337,
    },
    hederaTestnet: {
      url: hederaRpcUrl,
      chainId: 296,
      accounts: hederaAccounts,
    },
  },
  paths: {
    sources: "./contracts",
    tests: "./test",
    cache: "./cache",
    artifacts: "./artifacts",
  },
};

export default config;
