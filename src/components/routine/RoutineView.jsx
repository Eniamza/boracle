'use client';
import React, { useRef, useState, useEffect } from 'react';
import { X, Save, Download, Pencil } from 'lucide-react';
import RoutineTableGrid from '@/components/routine/RoutineTableGrid';
import { exportRoutineToPNG } from '@/components/routine/ExportRoutinePNG';
import { useIsMobile } from '@/hooks/use-mobile';

// Below this the full-size week table can be wider than the modal.
const FULL_GRID_MIN_WIDTH = 1200;

const useIsNarrow = () => {
    const [isNarrow, setIsNarrow] = useState(false);
    useEffect(() => {
        const query = window.matchMedia(`(max-width: ${FULL_GRID_MIN_WIDTH - 1}px)`);
        const update = () => setIsNarrow(query.matches);
        update();
        query.addEventListener('change', update);
        return () => query.removeEventListener('change', update);
    }, []);
    return isNarrow;
};

const RoutineView = ({
    title = "Routine",
    courses = [],
    onClose,
    onSave,
    isSaving = false,
    onRemoveCourse,
    showRemoveButtons = false,
    headerExtras,
    isModal = true,
    isOpen = true, // When false, animate out then call onClose
    isOwner = false,
    mobileAction,
    // Opt-in: always show the week table (not the day-card mobile view), using the
    // compact grid on narrower screens so it never scrolls sideways. Off by default
    // so existing consumers are unaffected.
    fitWeek = false,
    routineRefProp, // Allow parent to access ref
    showExportButton = true,
    onEdit,
    showDailySpan = false,
    showSeats = false,
}) => {
    const isNarrow = useIsNarrow();
    const internalRoutineRef = useRef(null);
    // Use prop ref if available, otherwise internal
    const routineRef = routineRefProp || internalRoutineRef;
    const exportRef = useRef(null);
    const isMobile = useIsMobile();
    const [isVisible, setIsVisible] = useState(false);
    const [mounted, setMounted] = useState(false);
    const [shouldRender, setShouldRender] = useState(isOpen);
    const isLockedByMe = useRef(false);

    const lockScroll = () => {
        if (!isLockedByMe.current) {
            const count = parseInt(document.body.dataset.scrollLockCount || '0', 10);
            if (count === 0) {
                const scrollY = window.scrollY;
                document.body.dataset.lockScrollY = scrollY.toString();
                document.body.style.position = 'fixed';
                document.body.style.top = `-${scrollY}px`;
                document.body.style.width = '100%';
            }
            document.body.dataset.scrollLockCount = (count + 1).toString();
            isLockedByMe.current = true;
        }
    };

    const unlockScroll = () => {
        if (isLockedByMe.current) {
            const count = parseInt(document.body.dataset.scrollLockCount || '0', 10);
            if (count <= 1) {
                document.body.style.position = '';
                document.body.style.top = '';
                document.body.style.width = '';
                const scrollY = parseInt(document.body.dataset.lockScrollY || '0', 10);
                window.scrollTo(0, scrollY);
                document.body.dataset.scrollLockCount = '0';
            } else {
                document.body.dataset.scrollLockCount = (count - 1).toString();
            }
            isLockedByMe.current = false;
        }
    };

    useEffect(() => {
        return () => {
            if (isLockedByMe.current) unlockScroll();
        };
    }, []);

    // Wait one frame before rendering modal content so useIsMobile resolves
    useEffect(() => {
        requestAnimationFrame(() => setMounted(true));
    }, []);

    // Handle isOpen changes — animate in/out
    useEffect(() => {
        if (isOpen) {
            setShouldRender(true);
            if (isModal) {
                lockScroll();
            }
            if (isModal && isMobile) {
                const timer = setTimeout(() => setIsVisible(true), 20);
                return () => clearTimeout(timer);
            }
        } else if (shouldRender) {
            // Animate out
            setIsVisible(false);
            if (isMobile && isModal) {
                const timer = setTimeout(() => {
                    setShouldRender(false);
                    unlockScroll();
                    onClose?.();
                }, 250);
                return () => clearTimeout(timer);
            } else {
                setShouldRender(false);
                unlockScroll();
                onClose?.();
            }
        }
    }, [isOpen, isModal, isMobile, shouldRender]);

    const handleClose = () => {
        if (isMobile && isModal) {
            setIsVisible(false);
            setTimeout(() => {
                setShouldRender(false);
                unlockScroll();
                onClose?.();
            }, 250);
        } else {
            setShouldRender(false);
            unlockScroll();
            onClose?.();
        }
    };



    const handleExport = async () => {
        if (!courses || courses.length === 0) return;

        // On mobile, use the hidden desktop table ref for export
        const ref = isMobile ? exportRef : routineRef;
        if (!ref.current) return;

        await exportRoutineToPNG({
            routineRef: ref,
            filename: title.toLowerCase().replace(/\s+/g, '-'),
            showToast: true,
        });
    };

    // Desktop content (unchanged)
    const DesktopContent = (
        <div className={`${isModal ? 'bg-white dark:bg-gray-900 rounded-lg max-w-[95vw] max-h-[95vh] w-full overflow-hidden flex flex-col shadow-xl' : 'w-full'}`}>
            {/* Header */}
            <div className="flex items-center justify-between p-4 border-b border-gray-200 dark:border-gray-700">
                <div className="flex flex-col">
                    <h2 className="text-xl font-semibold text-gray-900 dark:text-white">{title}</h2>
                    {headerExtras}
                </div>
                <div className="flex items-center gap-2">
                    {onSave && (
                        <button
                            onClick={onSave}
                            disabled={isSaving}
                            className="px-4 py-2 bg-green-600 hover:bg-green-700 disabled:bg-gray-400 dark:disabled:bg-gray-600 text-white rounded-lg flex items-center gap-2 transition-colors"
                        >
                            <Save className="w-4 h-4" />
                            {isSaving ? 'Saving...' : 'Save Routine'}
                        </button>
                    )}



                    {showExportButton && (
                        <button
                            onClick={handleExport}
                            disabled={courses.length === 0}
                            className={`px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg flex items-center gap-2 transition-colors ${isMobile ? 'hidden' : ''}`}
                        >
                            <Download className="w-4 h-4" />
                            Save as PNG
                        </button>
                    )}

                    {onEdit && (
                        <button
                            onClick={onEdit}
                            className="px-4 py-2 hover:bg-blue-100 dark:hover:bg-blue-900/30 text-blue-600 dark:text-blue-400 rounded-lg flex items-center gap-2 transition-colors border border-blue-200 dark:border-blue-800"
                            title="Edit Routine"
                        >
                            <Pencil className="w-4 h-4" />
                            Edit
                        </button>
                    )}

                    {onClose && (
                        <button
                            onClick={handleClose}
                            className="p-2 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg transition-colors text-gray-600 dark:text-gray-300"
                        >
                            <X className="w-5 h-5" />
                        </button>
                    )}
                </div>
            </div>

            {/* Grid */}
            <div className="flex-1 overflow-auto p-4" ref={routineRef}>
                <RoutineTableGrid
                    selectedCourses={courses}
                    showRemoveButtons={showRemoveButtons}
                    onRemoveCourse={onRemoveCourse}
                    className="h-full"
                    mobileAction={mobileAction}
                    compact={fitWeek && isNarrow}
                    showRooms
                    showDailySpan={showDailySpan}
                    showSeats={showSeats}
                />
            </div>
        </div>
    );

    // Mobile bottom-sheet content
    const MobileContent = (
        <>
            {/* Backdrop — tap to close */}
            <div
                className={`fixed inset-0 bg-black/40 backdrop-blur-sm z-[60] transition-opacity duration-200 ${isVisible ? 'opacity-100' : 'opacity-0'}`}
                onClick={handleClose}
            />

            {/* Bottom sheet — slides up, 80% height (20% gap on top) */}
            <div
                className={`fixed bottom-0 left-0 right-0 z-[61] bg-white dark:bg-gray-900 rounded-t-2xl shadow-2xl flex flex-col transform transition-transform duration-250 ease-out ${isVisible ? 'translate-y-0' : 'translate-y-full'}`}
                style={{ height: '80vh', maxHeight: '80vh' }}
            >
                {/* Drag handle */}
                <div className="flex justify-center pt-2.5 pb-1 flex-shrink-0">
                    <div className="w-10 h-1 bg-gray-300 dark:bg-gray-600 rounded-full" />
                </div>

                {/* Header */}
                <div className="flex items-center justify-between px-4 pb-3 border-b border-gray-200 dark:border-gray-700 flex-shrink-0">
                    <div className="flex flex-col min-w-0">
                        <h2 className="text-lg font-semibold text-gray-900 dark:text-white truncate">{title}</h2>
                        {headerExtras}
                    </div>
                    <div className="flex items-center gap-1.5 flex-shrink-0">
                        {onSave && (
                            <button
                                onClick={onSave}
                                disabled={isSaving}
                                className="p-2.5 bg-green-600 hover:bg-green-700 disabled:bg-gray-400 dark:disabled:bg-gray-600 text-white rounded-lg transition-colors"
                                title={isSaving ? 'Saving...' : 'Save Routine'}
                            >
                                <Save className="w-4 h-4" />
                            </button>
                        )}
                        {showExportButton && (
                            <button
                                onClick={handleExport}
                                disabled={courses.length === 0}
                                className="p-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg transition-colors"
                                title="Save as PNG"
                            >
                                <Download className="w-4 h-4" />
                            </button>
                        )}

                        {onEdit && (
                            <button
                                onClick={onEdit}
                                className="p-2.5 hover:bg-blue-100 dark:hover:bg-blue-900/30 text-blue-600 dark:text-blue-400 rounded-lg transition-colors border border-blue-200 dark:border-blue-800"
                                title="Edit Routine"
                            >
                                <Pencil className="w-4 h-4" />
                            </button>
                        )}


                        <button
                            onClick={handleClose}
                            className="p-2.5 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg transition-colors text-gray-600 dark:text-gray-300"
                        >
                            <X className="w-5 h-5" />
                        </button>
                    </div>
                </div>

                {/* Grid — scrollable */}
                <div className="flex-1 overflow-auto px-3 pt-3 pb-4 min-w-0" ref={routineRef}>
                    {fitWeek ? (
                        <div className="rounded-lg border border-gray-200 dark:border-gray-700 overflow-hidden">
                            <RoutineTableGrid
                                selectedCourses={courses}
                                showRemoveButtons={showRemoveButtons}
                                onRemoveCourse={onRemoveCourse}
                                forceDesktop
                                compact
                                showRooms
                                showDailySpan={showDailySpan}
                                showSeats={showSeats}
                            />
                        </div>
                    ) : (
                        <RoutineTableGrid
                            selectedCourses={courses}
                            showRemoveButtons={showRemoveButtons}
                            onRemoveCourse={onRemoveCourse}
                            className="h-full"
                            showDailySpan={showDailySpan}
                            showSeats={showSeats}
                        />
                    )}
                </div>
            </div>

            {/* Hidden desktop table for PNG export — wrapper is invisible, inner ref is clean */}
            {showExportButton && (
                <div
                    style={{
                        position: 'fixed',
                        left: 0,
                        top: 0,
                        width: '1800px',
                        opacity: 0,
                        pointerEvents: 'none',
                        zIndex: -1,
                        overflow: 'visible',
                    }}
                    aria-hidden="true"
                >
                    <div ref={exportRef}>
                        <RoutineTableGrid
                            selectedCourses={courses}
                            showRemoveButtons={false}
                            forceDesktop={true}
                            className=""
                            showDailySpan={showDailySpan}
                            showSeats={showSeats}
                        />
                    </div>
                </div>
            )}
        </>
    );

    if (!isModal) {
        return DesktopContent;
    }

    // Don't render modal until mounted (prevents desktop flash on mobile)
    if (!mounted || !shouldRender || isMobile === undefined) return null;

    if (isMobile) {
        return MobileContent;
    }

    // Desktop modal
    return (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-[60] p-4">
            {DesktopContent}
        </div>
    );
};

export default RoutineView;
