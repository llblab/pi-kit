import assert from "node:assert/strict";
import { X509Certificate } from "node:crypto";

const registry = "https://registry.npmjs.org/";
const predicateType = "https://slsa.dev/provenance/v1";

export function verifyUpdateProvenance(updates, lock, report) {
  assert.deepEqual(report.invalid, [], "npm reported invalid signatures or attestations");
  assert.deepEqual(report.missing, [], "npm reported missing registry signatures");
  assert.ok(Array.isArray(report.verified), "npm must return verified attestation bundles");
  for (const { name, to } of updates) {
    const spec = `${name}@${to}`;
    const repository = name.split("/")[1];
    const location = `node_modules/${name}`;
    const entries = report.verified.filter(item => item.name === name && item.version === to && item.location === location && item.registry === registry);
    assert.equal(entries.length, 1, `${spec}: missing or ambiguous verified registry entry`);
    const attestations = entries[0].attestationBundles?.filter(item => item.predicateType === predicateType);
    assert.equal(attestations?.length, 1, `${spec}: expected one verified SLSA v1 provenance attestation`);
    const { dsseEnvelope, verificationMaterial } = attestations[0].bundle;
    const statement = JSON.parse(Buffer.from(dsseEnvelope.payload, "base64").toString("utf8"));
    assert.equal(statement.predicateType, predicateType, `${spec}: signed predicate is not SLSA v1 provenance`);
    const locked = lock.packages[location];
    assert.equal(locked?.resolved, `${registry}${name}/-/${repository}-${to}.tgz`, `${spec}: lock must use the official npm tarball`);
    assert.match(locked?.integrity ?? "", /^sha512-[A-Za-z0-9+/]{86}==$/, `${spec}: lock must contain SHA-512 integrity`);
    assert.equal(statement.subject[0]?.digest?.sha512, Buffer.from(locked.integrity.slice(7), "base64").toString("hex"),
      `${spec}: attested tarball does not match the lock integrity`);
    // npm verifies the package subject and Sigstore signature; enforce our own release identity policy.
    const cert = verificationMaterial.certificate ?? verificationMaterial.x509CertificateChain?.certificates[0];
    assert.ok(cert, `${spec}: provenance must have a signing certificate`);
    const signer = new X509Certificate(Buffer.from(cert.rawBytes, "base64")).subjectAltName;
    assert.equal(signer, `URI:https://github.com/llblab/${repository}/.github/workflows/release.yml@refs/tags/v${to}`,
      `${spec}: unexpected provenance signing workflow or ref`);
    console.log(`Verified release provenance: ${spec}`);
  }
}
