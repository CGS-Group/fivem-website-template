## What does this change?

<!-- A short description, and the issue it closes if any (Closes #123). -->

## How was it tested?

- [ ] `npm run typecheck`
- [ ] `npm test`
- [ ] `npm run build`
- [ ] `npm run check:forbidden`
- [ ] Visual comparison (`tools/visual`, `npm run compare`) if public pages changed
- [ ] Admin end-to-end run (`tools/visual`, `npm run admin-e2e`) if the admin panel changed

## Checklist

- [ ] No secret, real Discord ID or real deployment address in the diff
- [ ] Documentation updated (README.md and README.fr.md) if behaviour or configuration changed
- [ ] New admin API routes check the role on the server and are listed in `server/admin.test.ts`
