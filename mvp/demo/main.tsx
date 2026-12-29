import "../src/lib/configure-schemas";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RentDemo } from "../src/features/rent-demo/RentDemo";
import "../src/styles/tokens.css";
import "../src/styles/base.css";
import "../src/styles/primitives.css";
import "../src/styles/rent-demo.css";

const skyline = document.getElementById("city-prices");
createRoot(document.getElementById("root")!).render(
  <StrictMode><RentDemo skyline={skyline} /></StrictMode>,
);
