/// <reference types="vitest/config" />
import { defineConfig } from "vite"
import react from "@vitejs/plugin-react"

export default defineConfig({
  plugins: [react()],
  build: { target: "es2022", sourcemap: false },
  // محطة عيلة راق ليها اختباراتها لوحدها (node --test) جوه فولدر hub
  test: { exclude: ["**/node_modules/**", "hub/**", "dist/**", "android/**"] },
})
