// Terraform plan JSON can retain canonical CLI inputs as strings even when
// resource expressions evaluate them as typed booleans or numbers. This only
// matches input values; resource/state checks must remain strictly typed.
export function terraformInputMatches(actual, expected) {
  if (actual === expected) return true;
  return (
    typeof actual === "string" &&
    ["boolean", "number"].includes(typeof expected) &&
    actual === String(expected)
  );
}
