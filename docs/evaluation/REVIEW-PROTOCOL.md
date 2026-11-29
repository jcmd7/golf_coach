# Human annotation and usability protocol

No completed human/user study is claimed. This protocol is ready for someone to run with permitted footage. Keep names, contact information and private recordings out of Git.

1. Choose recordings with documented redistribution rights, or evaluate private footage locally without publishing it. Record view, resolution, frame rate and whether the full subject/swing is visible.
2. Have a reviewer annotate a top-of-backswing interval before seeing model output. Mark ambiguous/unobservable events as unknown. Record reviewer expertise and whether the annotation is blinded. Do not treat a visible body position as verified club/ball contact.
3. Freeze annotations and input hashes. Run `npm run evaluate`; compare event time with the interval and separately report capture failures. Include every evaluated case, including failures.
4. Ask a participant to load an example, inspect an overlay, correct a checkpoint and compare clips. Record task completion, confusion, browser/device and voluntary feedback. Obtain permission before quoting feedback publicly.
5. Report denominators, selection limits and actual outcomes. Avoid presenting shared-host timings as phone performance or successful tracking as better golf.

Suggested private record fields: anonymous session ID, permitted clip ID, browser/device, task, completed yes/no, observed issue, approved quotation if any, and whether publication was permitted. Do not include personal contact details.
