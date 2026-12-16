import { Container } from "@/components/ui/container";

export default function HomePage() {
  return (
    <Container className="py-16">
      <h1 className="text-3xl font-bold text-foreground">CourseDeal</h1>
      <p className="mt-2 max-w-xl text-muted-foreground">
        Course listings from sources that authorize it, with honest, clearly labelled prices.
      </p>
    </Container>
  );
}
