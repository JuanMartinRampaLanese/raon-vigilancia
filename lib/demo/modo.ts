export function modoDemo() {
  return (
    process.env.NEXT_PUBLIC_DEMO_MODE === "true" ||
    (process.env.NEXT_PUBLIC_DEMO_MODE !== "false" &&
      !process.env.NEXT_PUBLIC_SUPABASE_URL)
  );
}
