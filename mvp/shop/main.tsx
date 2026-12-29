import "../src/lib/configure-schemas";
import { createRoot } from "react-dom/client";
import { BuyerPanel } from "../src/features/shop/BuyerPanel";
import "../src/features/shop/buyer.css";

createRoot(document.getElementById("root")!).render(<BuyerPanel/>);
