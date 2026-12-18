export const changelog = [
    {
        version: "1.29.0",
        date: "2026-12-18",
        changes: {
            new: [
                "Automate Routine: Pick your courses, set the days, times and faculty to avoid, and get conflict-free routines ranked for you. Inspired by Mehedi Hasan Tanvir's automate-routine",
                "Automate Routine shows live seats, marks full sections red and can hide routines that include them",
                "Automate Routine on phones has its own week view and tap-friendly pickers",
                "Chicken Coop: Find free labs by day and time",
                "Vanilla Proyas theme, with a new theme switcher",
                "Quick preview of routines on hover in PrePreReg",
                "More stats on the homepage"
            ],
            improved: [
                "Updated to the Spring 2027 semester",
                "Saved routines are grouped into collapsible semesters, opening the latest one that has routines",
                "Routine shortcuts always open on the current day",
                "Gradesheet Analyzer has a new mobile layout and remembers your data on your device",
                "Faster loading for routines, course materials and the course catalog",
                "Added a cleanup button for course swaps"
            ],
            fixed: [
                "Saved routines from past semesters no longer show up empty after a semester change",
                "The past semester list now updates without waiting for the cache to expire",
                "Fixed an infinite refresh loop in PrePreReg",
                "Fixed GPA rounding and input limits in the graduation planner"
            ]
        }
    },
    {
        version: "1.28.0",
        date: "2026-06-02",
        changes: {
            new: [
                "Gradesheet Analyzer: A powerful new tool with automated parsing, trajectory charting, and a graduation planner",
                "Dynamic Opengraph images for beautiful preview cards when sharing links on social media",
                "Added Badhon to the contributors page"
            ],
            improved: [
                "Added a dynamic 'Save Changes' modal for unsaved progress",
                "Auto-redirection to the previous page after a successful login",
                "Streamlined UI by removing redundant headers and over-branding",
                "Moved action buttons (save/upload) to the status bar for better accessibility"
            ],
            fixed: [
                "Resolved button styling UI bugs",
                "Fixed the sign-in message prompt"
            ]
        }
    },
    {
        version: "1.27.0",
        date: "2026-03-08",
        changes: {
            new: [
                "Course Directory. A convenient place all the mateirals to ever exist enriched by the community!",
                "C.R.E.E.P now can notify you if a swap you're interested in is posted",
                "You now will get additional mail notifications for swap actions"
            ],
            improved: [
                "HomePage's Recent Activity now shows community posts and is clickable"
            ],
            fixed: [
                ""
            ]
        }
    },
    {
        version: "1.26.0",
        date: "2026-03-02",
        changes: {
            new: [
                "Live Seat Updates (Mercure integration) for real-time tracking in the pre-registration page",
                "Added 'Only Show Selected Courses' filter to easily find classes in your routine",
                "New global acknowledgements section for feature inspirations and original owners",
                "Displayed GitHub username as subheading on the contributors page"
            ],
            improved: [
                "Massive performance optimization on the pre-registration page for smoother scrolling and filtering",
                "Reordered 'Avoid Faculty' filter to the top of the filters modal for better accessibility",
                "Consistent background colors across main and dashboard pages",
                "Homepage feature cards now have consistently aligned 'Visit' buttons"
            ],
            fixed: [
                "Prevented duplicate routine imports by tracking source routine IDs",
                "Exported PNGs no longer include the 'remove course' buttons",
                "Cleaned up redundant API swap endpoints"
            ]
        }
    },
    {
        version: "1.25.0",
        date: "2026-02-27",
        changes: {
            new: [
                "Swap Request Notification System. Get notified when your swap request is approved or rejected.",
                "Optimized mobile view for better user experience.",
                "Dynamic Opengraph images for better social media sharing experience of routines.",
                "Ramadan Timings now auto switches across the dashboard",
                "Editable Routine Names for saved routines",
                "Edit Saved Routines and Merged Routines.",
                "This changelog page now shows all updates and changes to the Boracle platform"
            ],
            improved: [
                "Lightmode UI Consistency",
                "Error toast now has a close button and doesn't persist indefinitely",
                "Hover Tooltip now shows faculty image as well as class schedules",
                "Importing a routine now retains the routine name",
                "Merged Routines now retains the routineID",
                "All loaders are now replaced with skeleton loaders"
            ],
            fixed: [
                "Fix a bug where hover tooltip stayed open when user clicked on it while the course was removed",
                "A routine export to PNG bug due to incompatible html-to-image version on Firefox >147.0.3",
                "Merged Routines on Mobile now correctly identifies time matches"
            ]
        }
    }
];
