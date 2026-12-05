import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import ErrorBoundary from "./ErrorBoundary";
import { initTheme } from "./theme";
import "./styles.css";
initTheme();
createRoot(document.getElementById("root")).render(<ErrorBoundary><App /></ErrorBoundary>);
