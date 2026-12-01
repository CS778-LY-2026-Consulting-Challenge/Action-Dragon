import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Compile Tailwind utilities during development and production builds.
export default defineConfig({
  plugins: [react(), tailwindcss()],
});
