
type ClassroomStudent = {
  id: string;
  full_name: string;
  admission_number: string;
  status: string | null;
  enrolled_at: string;
  enrolled_via: string;
};

export default function StudentRoster({
  students,
}: {
  students: ClassroomStudent[];
}) {
  const activeStudents = students.filter(
    (student) => student.status === "active"
  );

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-blue-700">
            Classroom management
          </p>
          <h2 className="mt-1 text-xl font-bold text-[#10213f]">
            My Classroom Students
          </h2>
          <p className="mt-2 text-sm text-slate-500">
            View students enrolled in this classroom.
          </p>
        </div>

        <div className="rounded-xl bg-blue-50 px-4 py-3 text-center">
          <p className="text-2xl font-extrabold text-blue-800">
            {activeStudents.length}
          </p>
          <p className="text-xs font-semibold text-blue-700">
            Active students
          </p>
        </div>
      </div>

      {students.length === 0 ? (
        <div className="mt-6 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center">
          <p className="font-semibold text-slate-700">
            No students have joined this classroom yet.
          </p>
          <p className="mt-2 text-sm text-slate-500">
            Students can join using the classroom join code.
          </p>
        </div>
      ) : (
        <div className="mt-6 overflow-x-auto">
          <table className="w-full min-w-[620px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <th className="px-4 py-3">Student</th>
                <th className="px-4 py-3">Admission number</th>
                <th className="px-4 py-3">Joined through</th>
                <th className="px-4 py-3">Date enrolled</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>

            <tbody>
              {students.map((student) => (
                <tr
                  key={student.id}
                  className="border-b border-slate-100 last:border-0"
                >
                  <td className="px-4 py-4 font-semibold text-slate-800">
                    {student.full_name}
                  </td>
                  <td className="px-4 py-4 text-slate-600">
                    {student.admission_number}
                  </td>
                  <td className="px-4 py-4 capitalize text-slate-600">
                    {student.enrolled_via.replace("_", " ")}
                  </td>
                  <td className="px-4 py-4 text-slate-600">
                    {new Date(student.enrolled_at).toLocaleDateString(
                      "en-NG",
                      { timeZone: "Africa/Lagos" }
                    )}
                  </td>
                  <td className="px-4 py-4">
                    <span
                      className={
                        student.status === "active"
                          ? "rounded-full bg-green-50 px-3 py-1 text-xs font-bold text-green-700"
                          : "rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-600"
                      }
                    >
                      {student.status || "Unknown"}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
