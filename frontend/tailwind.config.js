export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: { sans: ["Segoe UI", "system-ui", "-apple-system", "Roboto", "Helvetica Neue", "Arial", "sans-serif"] },
      colors: { brand: { 50: "#eef5ff", 100: "#d9e8ff", 500: "#2f6fd6", 600: "#2559b0", 700: "#1d4690", 900: "#13294d" } },
    },
  },
  plugins: [],
};
