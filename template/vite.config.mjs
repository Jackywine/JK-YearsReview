import { defineConfig } from "vite";
import { readFileSync, realpathSync } from "node:fs";
export default defineConfig({
  base: "./",
  server: {
    host: "127.0.0.1",
    port: 4296,
    strictPort: true,
    fs: { allow: [".", realpathSync("node_modules/@fontsource-variable")] },
  },
  plugins: [
    {
      name: "synthetic-dev-only",
      apply: "serve",
      transformIndexHtml(html) {
        const matte = readFileSync(
          "../skills/jk-yearsreview/assets/street.png",
        ).toString("base64");
        const score = readFileSync(
          "../skills/jk-yearsreview/assets/score.m4a",
        ).toString("base64");
        return html
          .replace(
            "<html lang",
            '<html data-matte="data:image/png;base64,' + matte + '" lang',
          )
          .replace(
            "</head>",
            `<script>
      window.__score="data:audio/mp4;base64,${score}";
      window.__art={};
      const counts=Array.from({length:366},(_,i)=>(i*53%11)%9);
      window.__year={year:2024,name:"flomo",theme:"original",private:false,counts,ratios:{},pieces:Array.from({length:24},(_,i)=>{const date=String(1+Math.floor(i/2)).padStart(2,'0')+(i%2?".23":".08");return {date,kind:"",title:date,idea:"",art:["t"+i]}})};
      </script></head>`,
          );
      },
    },
  ],
  build: {
    target: "es2022",
    assetsInlineLimit: 100000,
    cssCodeSplit: false,
    rollupOptions: { output: { inlineDynamicImports: true } },
    chunkSizeWarningLimit: 1800,
  },
});
