"use client";

import Script from "next/script";

declare global {
  interface Window {
    createLemonSqueezy?: () => void;
  }
}

export default function LemonSqueezyScript() {
  return (
    <Script
      src="https://app.lemonsqueezy.com/js/lemon.js"
      strategy="afterInteractive"
      onLoad={() => {
        window.createLemonSqueezy?.();
      }}
    />
  );
}
