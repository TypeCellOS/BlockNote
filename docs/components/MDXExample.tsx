import Example from "@/components/Example";
import { getExampleData } from "@/lib/getExampleData";
import { Suspense } from "react";

export default function MDXExample({ name }: { name: string }) {
  const [exampleGroupName, exampleName] = name.split("/");
  return (
    <Suspense fallback={null}>
      <Example exampleData={getExampleData(exampleGroupName, exampleName)} />
    </Suspense>
  );
}
