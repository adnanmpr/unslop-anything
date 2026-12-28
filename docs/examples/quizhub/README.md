# A real run on QuizHub

[QuizHub](https://github.com/ramkrishnajha5/QuizHub) is an open-source quiz app by [ramkrishnajha5](https://github.com/ramkrishnajha5), built with React, Vite, Tailwind and Firebase, under the MIT license. Thanks for sharing it.

We ran `/unslopovich treat the quiz setup screen` (today `/unslop-anything treat the quiz setup screen`) on commit `84ca084` and changed nothing by hand.

- [report.md](report.md): the full diagnosis and what the treatment did
- [treatment.diff](treatment.diff): the code change (5 files). Its ignore comments say `unslopovich-ignore`, the marker's name before the rename; the detector still reads it.

Score 10 to 18 out of 24. Detector findings on this screen 39 to 0.

The sandbox blocked Firestore and Open Trivia DB, so the folders, tests and topics in the screenshots are sample data. Both sides use the same sample data.

Three changes were left for the owner because they change how data loads. The biggest: if Open Trivia DB is down, the team's tests disappear too, because both loads share one `Promise.all`.

## Replaying the failure

[See the three browser captures](https://unslop-anything.dev/examples/#retry). We mounted the original QuizSetup component from 84ca084 in a memory router, then repeated the experiment with the [published patch](treatment.diff). We left the shared header and footer out. Chrome used a 390 × 740 viewport, 2× pixel density and reduced motion.

1. Return an empty folder list and no team quizzes. Simulate a signed-out user. Reject the first category request.
2. In the original, check that the category menu contains only its placeholder. In the patched version, check that the topic menu is disabled and the error offers a retry.
3. Click Try again. Resolve the next request with Science & Nature (17) and History (23). Choose 17 and check that Start is available with the default 15 questions.

These captures use local sample data. They test the recovery control. They do not establish that the remote services work or that the upstream app has adopted the patch.
