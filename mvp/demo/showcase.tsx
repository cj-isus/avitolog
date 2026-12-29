import "../src/lib/configure-schemas";
import { createRoot } from "react-dom/client";
import { useEffect } from "react";
import { ShoppingDemo } from "../src/features/shop/ShoppingDemo";
import "../src/styles/tokens.css";
import "../src/styles/base.css";
import "../src/styles/rent-demo.css";

function Showcase() {
  useEffect(() => {
    const target = location.hash.slice(1);
    if (["install", "start", "demo", "faq"].includes(target)) {
      document.getElementById(target)?.scrollIntoView({ behavior: "instant", block: "start" });
    }
  }, []);
  return <ShoppingDemo/>;
}

// Keep previously shared links to specific rental examples working.
if (["#compare", "#brick", "#park", "#river"].includes(location.hash)) {
  location.replace("./rent/" + location.hash);
} else {
  createRoot(document.getElementById("examples")!).render(<Showcase/>);
}
