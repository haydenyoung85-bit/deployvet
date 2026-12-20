// DeployVet site config. The only file to edit at deploy time.
// The anon (publishable) key is safe to be public. NEVER put a service_role / sb_secret_ key here.
window.DEPLOYVET_CONFIG = {
  SUPABASE_URL: "https://xlbjkhhcaqqxdviagymp.supabase.co",
  SUPABASE_ANON_KEY: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhsYmpraGhjYXFxeGR2aWFneW1wIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTI0OTQ4NTEsImV4cCI6MjEwODA3MDg1MX0.UKbmS-ms9Xg0zrx0nVVn2oV1nLyIAHD2Ty2B278FsHs",
  // Publishable key only. Safe to show in the browser. Never put a secret Stripe key here.
  STRIPE_PUBLISHABLE_KEY: "pk_live_51HOrSwC6h1nxGoI3lTAgRjYVrz4dU3fVOabyCcKR3pbEJguCVAlqCxdxCUvoRh1XWwRacViovU3kLKvpkjh7IqkW00iXQsjo3n",
  // Features whose Edge Functions are not deployed yet stay off (and say "coming soon" on the site).
  FEATURES: { rlsExport: true, history: true, portal: true, recheck: true, pushReroast: false, fixPr: false, preview: true },
};
