"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";

export default function CompanyProfilePage() {
  const router = useRouter();
  const [userId, setUserId] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [email, setEmail] = useState("");
  const [address, setAddress] = useState("");
  const [phone, setPhone] = useState("");
  const [logoUrl, setLogoUrl] = useState("");
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    async function loadProfile() {
      const { data: { user }, error: authError } = await supabase.auth.getUser();

      if (authError || !user) {
        router.replace("/login");
        return;
      }

      setUserId(user.id);
      setEmail(user.email ?? "");

      const { data, error: fetchError } = await supabase
        .from("company_profiles")
        .select("*")
        .eq("user_id", user.id)
        .maybeSingle();

      if (fetchError) {
        setError(fetchError.message);
      } else if (data) {
        setBusinessName(data.business_name ?? "");
        setEmail(data.email ?? user.email ?? "");
        setAddress(data.address ?? "");
        setPhone(data.phone ?? "");
        setLogoUrl(data.logo_url ?? "");
      }

      setLoading(false);
    }

    loadProfile();
  }, [router]);

  async function handleSave(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setMessage("");

    let uploadedFilePath: string | null = null;

    try {
      let finalLogoUrl = logoUrl;

      if (logoFile) {
        const allowedTypes = ["image/png", "image/jpeg", "image/webp"];

        if (!allowedTypes.includes(logoFile.type)) {
          throw new Error("Please select a PNG, JPG, or WebP image.");
        }

        if (logoFile.size > 2 * 1024 * 1024) {
          throw new Error("Logo size must not exceed 2 MB.");
        }

        const safeName = logoFile.name.replace(/[^a-zA-Z0-9.-]/g, "-");
        const filePath = `${userId}/${Date.now()}-${safeName}`;

        const { error: uploadError } = await supabase.storage
          .from("company-logos")
          .upload(filePath, logoFile, {
            contentType: logoFile.type,
            upsert: false,
          });

        if (uploadError) throw uploadError;

        uploadedFilePath = filePath;

        const { data } = supabase.storage
          .from("company-logos")
          .getPublicUrl(filePath);

        finalLogoUrl = data.publicUrl;
      }

      const { error: saveError } = await supabase
        .from("company_profiles")
        .upsert(
          {
            user_id: userId,
            business_name: businessName,
            email,
            address,
            phone,
            logo_url: finalLogoUrl,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "user_id" }
        );

      if (saveError) throw saveError;

      uploadedFilePath = null;
      setLogoUrl(finalLogoUrl);
      setLogoFile(null);
      setMessage("Company profile saved successfully.");
    } catch (err) {
      const originalMessage = err instanceof Error
        ? err.message
        : "An unexpected error occurred.";

      if (uploadedFilePath) {
        const { error: cleanupError } = await supabase.storage
          .from("company-logos")
          .remove([uploadedFilePath]);

        if (cleanupError) {
          setError(
            `${originalMessage} The newly uploaded logo could not be cleaned up.`
          );
        } else {
          setError(originalMessage);
        }
      } else {
        setError(originalMessage);
      }
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return <main className="min-h-screen flex items-center justify-center">Loading...</main>;
  }

  return (
    <main className="min-h-screen bg-zinc-50 dark:bg-zinc-950 py-10 px-4">
      <div className="max-w-2xl mx-auto">
        <div className="flex items-center justify-between mb-8">
          <h1 className="text-2xl font-bold text-zinc-900 dark:text-white">
            Company Profile
          </h1>
          <Link
            href="/dashboard"
            className="px-4 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 text-sm text-zinc-700 dark:text-zinc-200"
          >
            Back to Dashboard
          </Link>
        </div>

        <form
          onSubmit={handleSave}
          className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl shadow-lg p-6 space-y-5"
        >
          <div>
            <label className="block text-sm font-medium mb-2">Business Name</label>
            <input
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
              required
              className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent p-3"
              placeholder="Your company name"
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-2">Email</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent p-3"
              placeholder="company@example.com"
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-2">Phone</label>
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent p-3"
              placeholder="+212..."
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-2">Address</label>
            <textarea
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              rows={3}
              className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent p-3"
              placeholder="Company address"
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-2">Company Logo (PNG, JPG, WebP — max 2 MB)</label>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => setLogoFile(e.target.files?.[0] ?? null)}
              className="w-full text-sm"
            />
            {logoUrl && (
              <Image
                src={logoUrl}
                alt="Company logo"
                width={160}
                height={80}
                unoptimized
                className="mt-4 h-20 max-w-40 object-contain"
              />
            )}
          </div>

          {error && <p className="text-sm text-red-600">{error}</p>}
          {message && <p className="text-sm text-green-600">{message}</p>}

          <button
            type="submit"
            disabled={saving}
            className="w-full rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-medium py-3"
          >
            {saving ? "Saving..." : "Save Company Profile"}
          </button>
        </form>
      </div>
    </main>
  );
}
