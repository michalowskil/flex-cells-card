# Home overview

A single dashboard card for the house: outdoor weather, climate controls, door and window status, four rooms with 12-hour temperature charts, light and fan toggles, motion indicators, bedroom cover position, temperature-sensor batteries, and current power with a 24-hour chart.

The layout is a global HTML/CSS template. Room temperatures turn warm above 25 °C and cool at or below 18 °C. Tap the room icon and name to toggle that room's light, hold for more-info. The name turns warm yellow while the light is on. The motion icon on the right turns green while occupancy is detected, and the time next to it is how long the current motion or clear state has lasted. The bedroom tile also shows the cover position, with open, stop, and close buttons. While the cover is moving, that line changes to opening or closing instead of waiting for the final position. Room charts sit on the bottom edge of each tile, so neighboring charts stay aligned. The climate block in the lower-right corner of the header shows the current temperature, lets you change the target with plus and minus, and switches off, heat, or cool. Open doors and windows turn orange. Kitchen and bathroom fans toggle on tap. Each room shows its temperature-sensor battery, and the bedroom cover battery sits on the cover row. A reading turns red at or below 40%. The outdoor balcony battery appears in the header only when it is at or below 40%.

Add a new card to the dashboard and overwrite its entire configuration with the [home-overview.yaml](home-overview.yaml) file. Replace the entities with your own, including the room lights, motion sensors, `sensor.kinkiety_salon_power`, and `sensor.kinkiety_salon_energy`.

![Home overview](images/dark.png)
![Home overview](images/light.png)
