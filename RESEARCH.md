# Weights and reps: what the research says, and what the app does with it
Written 2026-12-23. Aim: muscle growth with two dumbbells (2 to 32 kg, steps of 2 kg), two sessions a week and 45 minutes. All numbers are in `js/data.js`, the rules in `js/engine.js`.

The short version: growth comes from enough hard sets, each ending close to your limit. The exact weight and rep count matter much less. So the app now works hardest at keeping sets close enough to the limit.

## Changed
| Rule | Before | Now | Why |
|---|---|---|---|
| Easy, Good, Too hard | Not explained | 4+, 1 to 3, or 0 good reps left | Growth improves as sets end closer to failure [1], and stopping 1 to 2 short gave the same growth as failure [2]. People guess about one rep too low [3]. |
| After Easy | 2 more reps | Next weight at once if about 8 reps are still possible there, otherwise 3 more reps | A set with 4 or more reps left is too far from the limit. |
| Last set | Same target | May go past it, 1 rep left (2 on presses) | Shows what you can do without an extra question. 3 reps past the target counts as easy. |
| Sets with uneven reps | Each set 1 more rep | Earlier sets first catch up with a better later set | A later, more tired set shows what the earlier ones can do. |
| Reps expected at a new weight | From the dumbbell alone | Your own body counts too | 2 kg more is little in a squat, where most of you is lifted, and a lot in a lateral raise. |
| Bench press and lateral raise | 3 sets | 4 sets | Counting a helping muscle as half a set, about 4 sets a week is the least that gives a measurable effect, and 5 to 10 the most efficient range [10]. Chest and side shoulders got 3 (glutes 12, back 7.5, legs and arms 6). Workout A stays under 45 minutes. |
| Light weights after a break | Always rounded down, so 4 kg became 2 kg | Same weight, 3 or 6 fewer reps, when rounding would cut over 15 points more than the 10% or 20% | Half the weight is far more than a break costs [13, 14]. 1 rep is about 3% of your strength. |
| Rest after small lifts | 60 s | 75 s | A small advantage above 60 s, none clear beyond 90 s [4]. |

## Kept, because the research agrees
- **6 to 20 reps, more reps first, then more weight.** Growth is similar from about 30% of your maximum and up if the effort is high [5, 6]. Adding reps worked as well as adding weight, in trained [7] and untrained people [8].
- **1 to 2 reps before failure.** The 2026 ACSM guideline finds no gain from going to failure [6].
- **Curl and triceps alternating.** Same growth in 36% less time [9].
- **Two sessions a week.** With the same weekly sets, how often you train hardly matters for growth [6, 10].
- **Lighter weeks 3 and 4, and never a forced easier week.** They are there for the habit. A full week off in the middle of nine did not help growth [11].
- **Slow lowering only when a weight is too light or the next too heavy.** Tempo by itself makes hardly any difference [12]. It just makes a light weight harder.
- **Breaks cost little.** Up to 4 weeks off showed no clear strength loss, on thin evidence [13], and after 10 weeks off muscle came back quickly [14].

## How sure is this
- Made-up lifters, not people, checked the rules: 200 per exercise, with a strength and body the app does not know. Sets ending 0 to 4 reps from the limit went from 74% to 88% in the first 8 weeks and from 83% to 92% over 24. The lifters follow the same strength formula as the app, so real life will be messier.
- How close to failure is best is still debated: [1] had to estimate it from descriptions, and one trial with a single set per exercise saw slightly more growth at failure. Training without a spotter settles it here.
- How much of the body counts in each exercise (`own`) is a careful estimate from general body proportions, not measured.
- [1], [2], [3], [8], [9] and [14] were read as abstracts or summaries.

## Sources
1. Robinson and others 2024, [closeness to failure, meta-regression](https://sportrxiv.org/index.php/server/preprint/view/295)
2. Refalo and others 2024, [failure or 1 to 2 reps left, 8 weeks](https://pubmed.ncbi.nlm.nih.gov/38393985/)
3. Halperin and others, [how well people guess reps left](https://sportrxiv.org/index.php/server/preprint/view/67)
4. Singer and others 2024, [rest between sets](https://www.frontiersin.org/articles/10.3389/fspor.2024.1429789/full)
5. Schoenfeld and others 2021, [weights for strength and growth](https://pmc.ncbi.nlm.nih.gov/articles/PMC7927075/)
6. American College of Sports Medicine 2026, [guideline built on 137 reviews](https://acsm.org/science-spotlight-acsm-releases-new-position-stand-on-resistance-training/)
7. Plotkin and others 2022, [more weight or more reps, trained](https://pmc.ncbi.nlm.nih.gov/articles/PMC9528903)
8. Chaves and others 2024, [more weight or more reps, untrained](https://doi.org/10.1055/a-2256-5857)
9. Burke and others, [alternating exercises](https://rgu-repository.worktribe.com/output/2934908/less-time-same-gains-comparison-of-superset-vs-traditional-set-training-on-muscular-adaptations)
10. Pelland and others 2025, [sets per week, meta-regression](https://link.springer.com/article/10.1007/s40279-025-02344-w)
11. Coleman and others 2024, [one week off](https://pmc.ncbi.nlm.nih.gov/articles/PMC10809978/)
12. [Lifting tempo, meta-analysis of 14 studies, 2025](https://www.researchgate.net/publication/398180995_How_Slow_Should_You_Go_A_Systematic_Review_With_Meta-Analysis_of_the_Effect_of_Resistance_Training_Repetition_Tempo_on_Muscle_Hypertrophy)
13. [Strength after a break, review](https://www.mdpi.com/2813-0413/1/1/1/htm)
14. Halonen and others 2024, [10 weeks off](https://pubmed.ncbi.nlm.nih.gov/39364857/)
