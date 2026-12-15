-- wipe.sql — empties the throwaway TEST database between suites. Included by 13 and 14.
-- Outside that database the first statement fails and the transaction changes nothing.

begin;
select 1 / (to_regnamespace('tracks_test') is not null)::int as in_test_database;
delete from tracks.ppmp_versions;
delete from tracks.ppmp_item_reviews;
delete from tracks.ppmp_items;
delete from tracks.ppmps;
delete from tracks.ppa_budget_adjustments;
delete from tracks.budget_enactments;
delete from tracks.disbursements;
delete from tracks.obligations;
delete from tracks.allotments;
delete from tracks.aip_actions;
delete from tracks.aips;
delete from tracks.statutory_fund_periods;
update tracks.aip_periods set status = 'open' where status <> 'open';
commit;
