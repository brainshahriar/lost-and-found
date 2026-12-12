import { useEffect, useRef, useState } from "react";

/**
 * Renders the official "Sign in with Google" button via Google Identity Services.
 *
 * Google hands us a signed ID token in the callback; it is posted straight to
 * /api/auth/google, which verifies the signature before trusting anything in it.
 * No client secret and no redirect are involved.
 */

const GSI_SRC = "https://accounts.google.com/gsi/client";

/** Minimal shape of the parts of the GIS API this component uses. */
interface GoogleIdentityServices {
  accounts: {
    id: {
      initialize: (config: {
        client_id: string;
        callback: (response: { credential?: string }) => void;
        auto_select?: boolean;
        cancel_on_tap_outside?: boolean;
      }) => void;
      renderButton: (
        parent: HTMLElement,
        options: {
          theme?: "outline" | "filled_blue" | "filled_black";
          size?: "small" | "medium" | "large";
          text?: "signin_with" | "signup_with" | "continue_with";
          shape?: "rectangular" | "pill";
          width?: number;
          logo_alignment?: "left" | "center";
        },
      ) => void;
    };
  };
}

declare global {
  interface Window {
    google?: GoogleIdentityServices;
  }
}

/** Injects the GIS script once, no matter how many buttons mount. */
let scriptPromise: Promise<void> | null = null;

function loadGoogleScript(): Promise<void> {
  if (scriptPromise) return scriptPromise;

  scriptPromise = new Promise<void>((resolve, reject) => {
    if (window.google?.accounts?.id) {
      resolve();
      return;
    }

    const existing = document.querySelector<HTMLScriptElement>(`script[src="${GSI_SRC}"]`);
    if (existing) {
      existing.addEventListener("load", () => resolve());
      existing.addEventListener("error", () => reject(new Error("Failed to load Google script")));
      return;
    }

    const script = document.createElement("script");
    script.src = GSI_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Failed to load Google script"));
    document.head.appendChild(script);
  });

  return scriptPromise;
}

interface GoogleSignInButtonProps {
  /** Receives the raw ID token from Google. */
  onCredential: (credential: string) => void | Promise<void>;
  /** Wording on the button — "signup_with" on the Register page. */
  text?: "signin_with" | "signup_with" | "continue_with";
  disabled?: boolean;
}

export default function GoogleSignInButton({
  onCredential,
  text = "signin_with",
  disabled = false,
}: GoogleSignInButtonProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [loadError, setLoadError] = useState(false);

  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined;

  // Kept in a ref so re-renders never re-initialize the Google client.
  const callbackRef = useRef(onCredential);
  useEffect(() => {
    callbackRef.current = onCredential;
  }, [onCredential]);

  useEffect(() => {
    if (!clientId) return;
    let cancelled = false;

    loadGoogleScript()
      .then(() => {
        if (cancelled || !containerRef.current || !window.google) return;

        window.google.accounts.id.initialize({
          client_id: clientId,
          callback: (response) => {
            if (response.credential) void callbackRef.current(response.credential);
          },
        });

        window.google.accounts.id.renderButton(containerRef.current, {
          theme: "outline",
          size: "large",
          text,
          shape: "rectangular",
          logo_alignment: "center",
          width: 320,
        });
      })
      .catch(() => {
        if (!cancelled) setLoadError(true);
      });

    return () => {
      cancelled = true;
    };
  }, [clientId, text]);

  // Without a Client ID there is nothing to render. In dev, say why.
  if (!clientId) {
    if (!import.meta.env.DEV) return null;
    return (
      <div className="rounded-lg border border-dashed border-gray-300 bg-gray-50 p-3 text-center">
        <p className="text-xs text-gray-500">
          Google Sign-In is off — add <code className="font-mono">VITE_GOOGLE_CLIENT_ID</code> to{" "}
          <code className="font-mono">.env</code> and restart the dev server.
        </p>
      </div>
    );
  }

  if (loadError) {
    return (
      <p className="text-center text-xs text-gray-500">
        Could not reach Google. Check your connection, or sign in with your email below.
      </p>
    );
  }

  return (
    <div
      className={`flex justify-center ${disabled ? "pointer-events-none opacity-50" : ""}`}
      aria-busy={disabled}
    >
      {/* Google renders its own iframe button inside this element. */}
      <div ref={containerRef} />
    </div>
  );
}
