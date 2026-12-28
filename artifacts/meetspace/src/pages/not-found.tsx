import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { BrandLogo } from "@/components/brand-logo";
import { ArrowLeft } from "lucide-react";

export default function NotFound() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-background text-foreground p-6 text-center space-y-5">
      <BrandLogo size="lg" />
      <div className="space-y-2">
        <h1 className="text-4xl font-extrabold text-slate-50">404</h1>
        <p className="text-slate-400 text-sm max-w-sm">
          We couldn&apos;t find that meeting room or page. Double-check the link and try again.
        </p>
      </div>
      <Link href="/">
        <Button className="bg-teal-500 hover:bg-teal-400 text-slate-950 font-semibold rounded-xl px-5">
          <ArrowLeft className="w-4 h-4 mr-1.5" />
          Back to IntelMeet
        </Button>
      </Link>
    </div>
  );
}
