// Serves the built app to phones and tablets on the same Wi-Fi: npm run lan
// It must be https: on a plain http address browsers forbid the camera and Bluetooth.
// Another address: npm run lan -- 192.168.1.20
import { execFileSync } from "node:child_process";
import { X509Certificate } from "node:crypto";
import { createSocket } from "node:dgram";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { preview } from "vite";

const PORT = Number(process.env.PORT ?? 5443);
const CERT_DIR = ".cert"; // in .gitignore: the key must stay on this computer

/** This computer's address on the network it uses. Connecting a UDP socket sends nothing. */
function networkAddress() {
  return new Promise((resolve, reject) => {
    const socket = createSocket("udp4");
    socket.once("error", reject);
    socket.connect(9, "192.0.2.1", () => {
      resolve(socket.address().address);
      socket.close();
    });
  });
}

/** A certificate for this address, made once and kept, so a phone asks only the first time. */
function certificate(address) {
  const key = `${CERT_DIR}/${address}.key`;
  const cert = `${CERT_DIR}/${address}.crt`;
  const usable = existsSync(key) && existsSync(cert) && Date.parse(new X509Certificate(readFileSync(cert)).validTo) > Date.now();
  if (!usable) {
    mkdirSync(CERT_DIR, { recursive: true, mode: 0o700 });
    execFileSync(
      "openssl",
      [
        "req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1", "-noenc", "-days", "365",
        "-subj", "/CN=Dotty", "-addext", `subjectAltName=IP:${address}`, "-addext", "extendedKeyUsage=serverAuth",
        "-keyout", key, "-out", cert,
      ],
      { stdio: ["ignore", "ignore", "pipe"] },
    );
  }
  return { key: readFileSync(key), cert: readFileSync(cert) };
}

if (!existsSync("dist/index.html")) throw new Error("Build the app first: npm run build");

const address = process.argv[2] ?? (await networkAddress());
await preview({ preview: { host: address, port: PORT, strictPort: true, https: certificate(address) } });

console.log(`
  Open this on a phone or tablet on the same Wi-Fi:

    https://${address}:${PORT}/
    https://${address}:${PORT}/?sim=1   to try printing without a printer

  The phone warns once that it does not know this computer. Choose "Advanced", then "Proceed"
  (iPhone: "Show Details", then "visit this website"). Stop with Ctrl+C.
`);
