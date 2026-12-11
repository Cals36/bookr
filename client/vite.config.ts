import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Port 5173 must match CLIENT_ORIGIN in server/.env, or the browser blocks API calls (CORS).
export default defineConfig({ plugins: [react()], server: { port: 5173 } });
