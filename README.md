# Gamepad Tool

A local browser app for monitoring gamepad inputs and checking whether analog sticks return to center. It works with controllers that your browser and operating system expose through the Gamepad API, including many PlayStation and Xbox controllers. Input data stays in your browser.

## Run

Install Node.js, then in this folder run:

```powershell
node server.mjs
```

Open [http://localhost:4173](http://localhost:4173) in a current desktop browser. Keep the terminal open while using the app; press Ctrl+C in the terminal to stop it. No package installation is required.

Connect your controller by USB or Bluetooth, focus the page, and press a controller button to make it visible to the browser. Choose a controller from the list if more than one is connected. If it does not appear, check the OS connection, reconnect it, and try another supported browser. Controller, driver, browser, and connection-method support varies.

## Check inputs

- **Analog sticks:** Watch the live X and Y values and position indicators. Values near zero represent the center.
- **Buttons and triggers:** Press each control and look for the corresponding value and highlight. Trigger values are typically analog. Expand raw axes to inspect all axis values.
- **Guided drift test:** Let go of both sticks and start the test. For each requested direction, move the indicated stick until detected, release both sticks, and confirm the release. Keep them untouched during measurement. The test samples initial rest and every directional release, and reports the largest resting offset for each stick. Suspected drift is also shown provisionally during an incomplete test. If a direction cannot be detected, end the test; any warning remains visible, but no final pass is given.

The threshold is a normalized radial distance from center; its default of **0.10** is an adjustable heuristic, not a manufacturer's tolerance. A reading greater than the threshold indicates suspected drift; readings at or below it pass this particular test. Small offsets may be normal. Use a smaller threshold for greater sensitivity, or a larger one to ignore minor offsets. A pass does not mean every controller function is healthy, and a warning cannot distinguish physical damage from calibration, software, or driver behavior.

The guided test and named controls require the browser's standard controller mapping. For nonstandard mappings the app shows numbered raw axes and buttons only; it does not guess which input is a stick or trigger. The test is incomplete if interrupted, the page is hidden, the selected controller changes or disconnects, or valid readings cannot be collected. Start again after resolving the issue.

## Test

Run the deterministic diagnostic tests with:

```powershell
node --test diagnostics.test.mjs
```

For a physical check, connect a standard-mapped controller, verify both sticks and buttons update, complete the guided test, and check that disconnecting the controller or hiding the page during a test reports it as incomplete. Real controller compatibility cannot be established by automated simulated input alone.
