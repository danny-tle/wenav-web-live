"use client";

export default function InfoSection() {
  return (
    <section id="content" className="bg-white py-20 px-2">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="rounded-[32px] 1sm:px-16 lg:px-24 py-0">
          
          <div className="max-w-2xl text-black text-[15px] leading-[1.7]">
            
            <p className="text-7xl font-bold text-black mb-3">Aware.</p>
            <p className="text-7xl font-bold text-purple-700 mb-3">Safe.</p>
            <p className="text-7xl font-bold text-black mb-3">Connected.</p>

            <p className="mt-10 text-lg leading-relaxed text-gray-800">
              WeNav is an assistive technology system designed to improve outdoor
              mobility and safety for visually impaired individuals. It combines a
              sensor-equipped smart vest with a companion mobile application to
              detect obstacles, record dangerous events, and visualize
              walking-related data. With user consent, incident-related contextual
              data can be analyzed through an administrator interface to support
              post-incident understanding and long-term safety improvements. By
              focusing on accessibility, privacy-aware data collection, and
              real-world usability, WeNav extends smart walking assistance beyond
              real-time alerts.
            </p>
            {/* <p className="mb-6">
              WeNav helps visually impaired users detect obstacles, report hazards,
              and share safety information with caregivers.
            </p>

            <p>
              WeNav is a safety navigation system designed to support visually impaired users.
              It helps users stay aware of nearby obstacles and report hazards in real time.
              Caregivers and administrators can review safety information to better support users.
            </p> */}

          </div>

        </div>
      </div>
    </section>
  );
}