import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
// The proxy keeps the API same-origin, so the httpOnly cookie works without CORS tricks.
export default defineConfig({ plugins: [react()], server: { proxy: { "/api": "http://localhost:5000" } } });
