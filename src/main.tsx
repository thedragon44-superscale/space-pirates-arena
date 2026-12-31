import ReactDOM from "react-dom/client";
import "@fontsource/michroma/400.css";
import "@fontsource/saira/400.css";
import "@fontsource/saira/500.css";
import "@fontsource/saira/600.css";
import "@fontsource/saira/700.css";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/500.css";
import "@fontsource/ibm-plex-mono/600.css";
import "@fontsource/ibm-plex-mono/700.css";
import App from "./App";
import { ErrorBoundary } from "./app/ErrorBoundary";
import "./App.css";
import { installDiagnosticsCollectors } from "./services/diagnosticsCollector";

installDiagnosticsCollectors();

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);
