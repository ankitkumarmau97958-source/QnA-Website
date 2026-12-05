import { useEffect, useRef, useState } from "react";
import { api } from "./api";

// "Sign in with Google" button. Shows nothing when the server has no GOOGLE_CLIENT_ID.
let script;
const loadScript = () => (script ||= new Promise((ok, fail) => {
  const s = document.createElement("script");
  s.src = "https://accounts.google.com/gsi/client"; s.async = true; s.onload = ok; s.onerror = fail;
  document.head.appendChild(s);
}));

export default function GoogleButton({ onUser, onError }) {
  const box = useRef();
  const [show, setShow] = useState(false);
  useEffect(() => {
    let live = true;
    api.config().then(async ({ googleClientId }) => {
      if (!googleClientId || !live) return;
      await loadScript();
      if (!live) return;
      setShow(true);
      window.google.accounts.id.initialize({
        client_id: googleClientId,
        callback: (r) => api.google(r.credential).then(onUser).catch((e) => onError(e.message)),
      });
      window.google.accounts.id.renderButton(box.current, {
        theme: document.documentElement.dataset.theme === "dark" ? "filled_black" : "outline",
        size: "large", shape: "pill", width: Math.min(344, box.current.offsetWidth || 344), text: "continue_with",
      });
    }).catch(() => {});
    return () => { live = false; };
  }, []);
  return (
    <div style={{ display: show ? "block" : "none" }}>
      <div ref={box} className="gbtn" />
      <div className="or"><span>or</span></div>
    </div>
  );
}
