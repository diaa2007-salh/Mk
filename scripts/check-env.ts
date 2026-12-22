import "dotenv/config";
import { getEnvironment } from "../src/lib/env";

getEnvironment();
console.info("Server environment configuration is valid.");
