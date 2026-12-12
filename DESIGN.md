# TaskTrackr

A student should be able to sign in, find work due today, and start a focus session without arranging the board first.

The sign-in illustration uses the timer defaults and sixty ticks. The same clock appears during focus, with tabular figures and phase controls. Pine (#0c473c), wheat (#ffe28e) and white carry through to the masthead. Avenir Next and Trebuchet MS use local fonts. Menlo and Consolas distinguish clock readings.

The daily header separates today's completed count from progress across the whole board. Filtering affects the visible count. Lane totals belong beside their labels, and session progress belongs to each task. On smaller screens, four columns collapse to two, then one. Each task can be completed or reopened without dragging.

## Interaction checks

- Try search, due dates and clearing filters on a touch screen. Start a timer, then visit History and return to Tasks.
- Use N to open a task. Move both ways through the dialog with Tab, then press Escape. Check focus restoration.
- Complete a task, reload, then reopen it. Check its new position in Upcoming.
- With reduced motion, test card movement, focus changes and reading order at 375, 800 and 1440 CSS pixels.

## History

Use wheat bars on the focus dial’s pine background to compare completed work over seven local calendar days. Select a bar to inspect that date across both views. Keep breaks and incomplete sessions in the log and outside the focus total. Group the log by date, with times and durations aligned for scanning. On phones, the date heads each section and the week stays in view without sideways scrolling.
