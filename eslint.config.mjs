import tseslint from "typescript-eslint";
export default [...tseslint.configs.recommended, { ignores: ["**/dist/**","**/out/**","**/.next/**"] },
  // A leading underscore marks a deliberately unused name, e.g. destructuring that strips purchase tokens from responses.
  { rules: { "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_", destructuredArrayIgnorePattern: "^_" }] } }];
