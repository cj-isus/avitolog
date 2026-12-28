import { z } from "zod";

// Both the extension and the packaged app enforce a strict script CSP.
// Select Zod's interpreter before the application creates any schemas.
z.config({ jitless: true });
