import { useEffect, useState } from "react";
import type { PhotoCredit } from "@shared/api";
import SiteHeader from "@/components/SiteHeader";
import { apiRequest } from "@/lib/api";

/**
 * Attribution for the photos used in the sample reports — required by the
 * Creative Commons licenses they are published under.
 */
export default function Credits() {
  const [credits, setCredits] = useState<PhotoCredit[] | null>(null);

  useEffect(() => {
    apiRequest<{ photos: PhotoCredit[] }>("/api/credits").then((result) =>
      setCredits(result.ok && result.data ? result.data.photos : []),
    );
  }, []);

  return (
    <div className="min-h-screen bg-gradient-to-br from-orange-50 via-white to-amber-50">
      <SiteHeader />
      <main className="max-w-3xl mx-auto px-4 sm:px-6 py-10">
        <h1 className="text-2xl font-bold text-gray-900">
          Sample photo credits
        </h1>
        <p className="text-gray-600 mt-2 mb-6 text-sm">
          The demonstration reports use photographs from Wikimedia Commons,
          shared by their authors under free licenses. Photos that students
          upload are their own.
        </p>

        {credits === null ? (
          <p className="text-gray-500 text-sm">Loading…</p>
        ) : credits.length === 0 ? (
          <p className="text-gray-500 text-sm">
            No sample photos are installed.
          </p>
        ) : (
          <ul className="bg-white rounded-2xl border border-gray-200 divide-y divide-gray-100">
            {credits.map((credit) => (
              <li
                key={credit.sourceUrl || credit.title}
                className="px-5 py-3 text-sm"
              >
                <a
                  href={credit.sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium text-gray-900 hover:text-orange-700 hover:underline"
                >
                  {credit.title}
                </a>
                <p className="text-gray-600">
                  by {credit.author} ·{" "}
                  {credit.licenseUrl ? (
                    <a
                      href={credit.licenseUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="underline underline-offset-2"
                    >
                      {credit.license}
                    </a>
                  ) : (
                    credit.license
                  )}
                </p>
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}
