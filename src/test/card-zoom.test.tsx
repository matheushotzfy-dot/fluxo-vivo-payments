import { beforeEach, describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { CardZoomControl, ZOOM_DEFAULT, ZOOM_WIDTHS, readZoom, useCardZoom } from "@/components/seller-ui/CardZoom";

function Demo() {
  const zoom = useCardZoom("demo");
  return (<><CardZoomControl zoom={zoom} what="produtos" /><div data-testid="grid" {...zoom.grid} /></>);
}
const width = () => screen.getByTestId("grid").style.getPropertyValue("--card-min");

describe("tamanho dos cartões", () => {
  beforeEach(() => localStorage.clear());

  it("começa no meio, aumenta e diminui até o limite e guarda a escolha por lista", () => {
    render(<Demo />);
    expect(width()).toBe(`${ZOOM_WIDTHS[ZOOM_DEFAULT]}px`);
    const less = screen.getByRole("button", { name: "Diminuir os cartões" }) as HTMLButtonElement;
    const more = screen.getByRole("button", { name: "Aumentar os cartões" }) as HTMLButtonElement;
    fireEvent.click(less); fireEvent.click(less);
    expect(width()).toBe(`${ZOOM_WIDTHS[0]}px`);
    expect(less.disabled).toBe(true);
    for (let i = 0; i < 6; i++) fireEvent.click(more);
    expect(width()).toBe(`${ZOOM_WIDTHS[ZOOM_WIDTHS.length - 1]}px`);
    expect(more.disabled).toBe(true);
    expect(localStorage.getItem("vp-zoom:demo")).toBe(String(ZOOM_WIDTHS.length - 1));
    expect(readZoom("outra-lista")).toBe(ZOOM_DEFAULT);
  });

  it("valor estranho guardado não quebra a tela", () => {
    localStorage.setItem("vp-zoom:demo", "abc");
    expect(readZoom("demo")).toBe(ZOOM_DEFAULT);
    localStorage.setItem("vp-zoom:demo", "99");
    expect(readZoom("demo")).toBe(ZOOM_WIDTHS.length - 1);
    localStorage.setItem("vp-zoom:demo", "-3");
    expect(readZoom("demo")).toBe(0);
  });
});
