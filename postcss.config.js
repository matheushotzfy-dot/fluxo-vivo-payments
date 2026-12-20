import tailwindcss from "tailwindcss";
import autoprefixer from "autoprefixer";
import cnGuard from "./postcss.cn-guard.cjs";

export default {
  // cnGuard vem antes do Tailwind: guarda o CSS legado fora do escopo [data-cn] (ver DESIGN.md).
  plugins: [cnGuard(), tailwindcss(), autoprefixer()],
};
