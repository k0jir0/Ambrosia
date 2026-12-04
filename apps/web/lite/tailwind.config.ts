import base from "../tailwind.config";

const config = {
  ...base,
  content: { relative: true, files: ["../src/**/*.{ts,tsx}", "./*.jsx", "./pages/**/*.jsx"] },
};
export default config;
