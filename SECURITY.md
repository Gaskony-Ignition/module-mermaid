# Security Policy

## Supported versions

Security fixes are released against the latest published version only. Update to the
current release before reporting an issue against an older one.

## Scope

The module is a Perspective component that renders a Mermaid definition in the browser.
It adds no REST routes and runs no code on the gateway beyond registering the component
and serving its static files from `/res/gaskony-mermaid/`.

- `securityLevel` defaults to `strict`; an unrecognised value falls back to `strict`.
  `antiscript`, `loose` and `sandbox` are settable, and `loose` allows click handlers in a
  definition. Keep `strict` for any definition that comes from an untrusted source.
- Mermaid sanitises diagram text with DOMPurify under the strict level.

## Module signing

Every release is signed with the Gaskony module certificate; the gateway verifies the
signature on install. Signing credentials are not stored in version control (see
`gradle.properties.template`).

## Reporting a vulnerability

Use GitHub Security Advisories, not a public issue:

1. Go to <https://github.com/Gaskony-Ignition/module-mermaid/security/advisories>
2. Choose **New draft security advisory**
3. Describe the issue, how to reproduce it, the affected versions and the impact

Reports are handled privately until a fixed release is out.
