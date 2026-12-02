import {defineConfig} from 'vite';

// A relative base lets the build run from any sub-path, e.g. GitHub Pages
// at https://<user>.github.io/<repo>/.
// 相对 base 让构建结果可以放在任意子路径下运行，比如 GitHub Pages 的 /<repo>/。
export default defineConfig(({command}) => ({
  base: command === 'build' ? './' : '/',
}));
