# Poker Coach

A personal trainer for No-Limit Hold'em. Study tool only: close it before playing online.

    npm install
    npm run dev          # run the app
    npm test             # check the content and test the maths
    npm run build        # check the content, then build into dist/
    npm run report       # print key maths results
    npm run content -- --show   # print every finished exercise

Exercises live in `content/exercises/`, one file each. The build plays every hand, calculates
every number, and stops if anything is wrong. Texts use placeholders such as `{equityNeeded}`;
percentages typed by hand are refused. A full guide to adding exercises comes in stage 6.
