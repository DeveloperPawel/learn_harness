import { mountDiagramPlayer } from "./player.js";

export function activate(ctx) {
  ctx.registerCodeBlock({
    language: "diagram",
    mount(container, block) {
      const player = mountDiagramPlayer(container, {
        source: block.source,
        incomplete: block.incomplete,
        signal: block.signal,
        autoplay: true,
      });
      return () => player.dispose();
    },
  });
}
