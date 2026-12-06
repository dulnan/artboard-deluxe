# raf()

Implements a `requestAnimationFrame` callback and calls the `artboard.loop()`
method.

The loop stops while nothing changes and starts again when the artboard requests
a frame, for example after a pointer move, a size change or an option change.
Plugins are therefore only looped when something changed.

## Usage

No additional markup or CSS is needed.

```typescript
import { createArtboard, raf } from 'artboard-deluxe'

const artboard = createArtboard(document.getElementById('artboard'), [raf()])
```

## Custom

Instead of using this plugin you can also implement your own loop handler.

```typescript
import { createArtboard } from 'artboard-deluxe'

const artboard = createArtboard(document.getElementById('artboard'))

let rafId: number | null = null

function schedule() {
  if (rafId === null) {
    rafId = window.requestAnimationFrame(loop)
  }
}

function loop(time: number) {
  rafId = null
  const ctx = artboard.loop(time)

  // Keep looping only while something changes.
  if (ctx.changed) {
    schedule()
  }
}

// Restart the loop when the artboard requests a frame.
artboard.onRequestFrame(schedule)
schedule()
```

If you prefer to loop on every frame, you can also ignore `changed` and call
`window.requestAnimationFrame(loop)` unconditionally.
