import { defineConfig } from 'vite'

// 웹에서는 주소가 /manga-duel/ 아래에 놓이므로 파일을 상대 경로로 찾는다.
export default defineConfig({ base: './' })
