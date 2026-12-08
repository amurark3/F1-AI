import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { FitAside } from "./FitAside";

describe("FitAside", () => {
  it("is a labelled scroll region that fills its grid cell from lg", () => {
    render(
      <FitAside label="Chance of the title" className="p-5">
        <p>row</p>
      </FitAside>,
    );
    const region = screen.getByRole("region", { name: "Chance of the title" });
    expect(region).toHaveTextContent("row");
    expect(region).toHaveClass("overflow-y-auto", "lg:absolute", "lg:inset-0", "max-h-[60vh]", "p-5");
    expect(region.parentElement).toHaveClass("relative", "min-h-0");
  });

  it("sizes the outer frame when asked, e.g. a minimum height beside a short neighbour", () => {
    render(
      <FitAside label="2027 calendar" frameClassName="lg:min-h-[320px]">
        x
      </FitAside>,
    );
    expect(screen.getByRole("region", { name: "2027 calendar" }).parentElement).toHaveClass("lg:min-h-[320px]");
  });

  it("works without extra classes", () => {
    render(<FitAside label="Order">x</FitAside>);
    expect(screen.getByRole("region", { name: "Order" })).toBeInTheDocument();
  });
});
