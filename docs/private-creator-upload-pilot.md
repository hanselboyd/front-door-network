# Creator upload pilot

Uploads never create a Film row and never set a publication flag. Only a verified, completed upload can be attached to a NEW Submission. Existing link-only intake is retained. Poster and landscape files are stored in the existing artwork database and served to administrators. Review video playback uses a separate Bunny library and short-lived administrator-only embed links.

Before enabling:
- Create a separate Bunny Stream library named Front Door — Private Review. Do not change the existing distribution library.
- Enable embed-view token authentication and CDN token protection; disable direct play and exposed originals. Verify unsigned embed and direct HLS/MP4 requests are denied. Verify signed administrator playback works. Keep original files private if retained.
- Set BUNNY_REVIEW_LIBRARY_ID, BUNNY_REVIEW_API_KEY and BUNNY_REVIEW_TOKEN_KEY directly in Railway. The library ID must differ from BUNNY_STREAM_LIBRARY_ID.
- Set BUNNY_REVIEW_SECURITY_VERIFIED=true only after the above verification. Set CREATOR_UPLOAD_ACCOUNT_IDS to explicitly approved creator account IDs, not email addresses. Set CREATOR_UPLOAD_ENABLED=true only for the controlled pilot. Do not enable for general anonymous use.
- Test with a synthetic MP4 and artwork. Confirm no public web/Roku listing, administrator-only review, no cross-account attachment, completed encoding, and normal legacy URL submission.
- Pilot limits: three upload reservations per account and ten globally per rolling day; 2 GB client-declared video maximum (the Bunny direct upload signature does not enforce a hard byte cap), 5 MB server-enforced per artwork. A two-hour reservation supports retry in the same browser form. Abandoned uploads and associated media require manual review and cleanup; no automatic deletion is enabled.
- Before opening the pilot to all filmmakers, implement verified creator identity, provider-enforced video quotas/size and spending controls, durable cross-page recovery, automated orphan retention/cleanup, and an explicit accepted-submission-to-distribution transfer workflow. Trailer file upload is deferred; trailer URL remains supported. General publication is never automatic.
