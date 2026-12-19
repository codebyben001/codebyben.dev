// Minimal reproductions of two branches, independent of the full task runner.
export function compare() {
  const fields = { "~1": "literal token", "/": "slash key" };
  const token = "/~01".slice(1);
  const reference = token.replaceAll("~1", "/").replaceAll("~0", "~");
  const candidate = token.replaceAll("~0", "~").replaceAll("~1", "/");
  const versions = ["1.0.0-beta", "1.0.0"];
  // For equal numeric triples, only the left side has a prerelease.
  const [a, b] = versions.map((v) => Number(v.includes("-")));
  const order = (n) => (n < 0 ? "beta below stable" : n > 0 ? "beta above stable" : "equal");
  return [
    ["json-pointer", fields[reference], fields[candidate]],
    ["semver-compare", order(b - a), order(a - b)],
  ]
    .map(
      ([name, expected, actual]) =>
        name +
        " · " +
        (expected === actual ? "pass" : "regression") +
        "\nExpected " +
        expected +
        ", received " +
        actual,
    )
    .join("\n\n");
}
if (typeof document !== "undefined") {
  const run = document.querySelector("#run");
  run.hidden = false;
  run.onclick = () => {
    document.querySelector("#parser-output").textContent = compare();
  };
} else console.log(compare());
