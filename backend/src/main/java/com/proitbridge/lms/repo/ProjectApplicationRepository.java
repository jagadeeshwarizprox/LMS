package com.proitbridge.lms.repo;

import com.proitbridge.lms.domain.ProjectApplication;
import org.springframework.data.mongodb.repository.MongoRepository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface ProjectApplicationRepository extends MongoRepository<ProjectApplication, String> {
    Optional<ProjectApplication> findByOfferingIdAndLearnerId(String offeringId, String learnerId);
    List<ProjectApplication> findByLearnerId(String learnerId);
    List<ProjectApplication> findByOfferingId(String offeringId);
    List<ProjectApplication> findByOfferingIdIn(Collection<String> offeringIds);
    long countByOfferingIdAndStatus(String offeringId, String status);
}
