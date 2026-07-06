import nextVitals from "eslint-config-next/core-web-vitals";

const config = [
  {
    ignores: ["dist/**", ".next/**"],
  },
  ...nextVitals,
];

export default config;
