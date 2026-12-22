import React from 'react';

// Separate document with no scripts, popups, forms, remote images or network requests.
export default function EmailPreview({html}) {
  const policy = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'";
  const source = '<meta http-equiv="Content-Security-Policy" content="' + policy + '"><style>body{font:14px/1.5 system-ui;overflow-wrap:anywhere}img{max-width:100%}</style>' + html;
  return <iframe title="Predogled sporočila" sandbox="" referrerPolicy="no-referrer" className="w-full min-h-[220px] border-0" srcDoc={source} />;
}
